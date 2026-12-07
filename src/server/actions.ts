"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ZodError, z } from "zod";
import type { Prisma, StatusCategory, WorkspaceRole } from "@prisma/client";
import { DEFAULT_STATUSES } from "@/lib/constants";
import { parseDate } from "@/lib/utils";
import { logActivity, mentionedPeople, notifyUser } from "./activity";
import {
  createSession,
  clearSession,
  getCurrentUser,
  hashPassword,
  hashToken,
  newToken,
  rateLimit,
  setWorkspaceId,
  verifyPassword,
} from "./auth";
import { assertLastOwner, assertManage, getContext, requireProject, requireTask, requireUser } from "./context";
import { prisma } from "./db";
import { ActionError } from "./errors";
import { authMailer } from "./mail";
import type { ActionResult } from "@/lib/types";

function fail(error: unknown): ActionResult {
  if (typeof error === "object" && error && "digest" in error) throw error;
  if (error instanceof ActionError) return { ok: false, error: error.message };
  if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? "Invalid input." };
  console.error(error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

function refresh() {
  revalidatePath("/", "layout");
}

const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .regex(/[A-Za-z]/, "Include a letter.")
  .regex(/\d/, "Include a number.")
  .refine((value) => Buffer.byteLength(value) <= 72, "Use a password of 72 bytes or fewer.");

const emailSchema = z.string().trim().max(191).email("Enter a valid email.").transform((value) => value.toLowerCase());
const rawTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const resetMessage = "If an active account exists for that email, you’ll receive a reset link.";

function safeNext(value?: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\x00-\x20\x7f]/.test(value)) return null;
  return value;
}

async function requestMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",").at(-1)?.trim().slice(0, 64) || "local",
    userAgent: h.get("user-agent")?.slice(0, 191),
  };
}

export async function register(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        name: z.string().trim().min(2, "Name is required.").max(80),
        email: emailSchema,
        password: passwordSchema,
      })
      .parse(input);
    const meta = await requestMeta();
    if (!(await rateLimit(`register:${meta.ip}`, 5))) throw new ActionError("Too many attempts. Wait a few minutes.");
    const send = authMailer();
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) throw new ActionError("An account with that email already exists.");
    const token = newToken();
    await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash: await hashPassword(data.password),
        emailTokens: { create: { tokenHash: token.hash, expiresAt: new Date(Date.now() + 86_400_000) } },
      },
    });
    await send("verify", data.email, token.raw);
    return { ok: true, message: "Check your email for the verification link." };
  } catch (error) {
    return fail(error);
  }
}

export async function verifyEmail(input: unknown): Promise<ActionResult> {
  try {
    const { token, password } = z.object({ token: rawTokenSchema, password: z.string().min(1).max(4096) }).parse(input);
    const { ip } = await requestMeta();
    if (!(await rateLimit(`verify-ip:${ip}`, 20))) throw new ActionError("Too many attempts. Wait a few minutes.");
    const row = await prisma.emailToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!row || row.expiresAt <= new Date() || !row.user.active || !(await verifyPassword(password, row.user.passwordHash))) {
      throw new ActionError("The verification link or password is invalid.");
    }
    await prisma.$transaction(async (tx) => {
      const now = new Date();
      if (!(await tx.emailToken.deleteMany({ where: { id: row.id, expiresAt: { gt: now } } })).count) {
        throw new ActionError("This verification link is invalid or expired.");
      }
      await tx.user.update({ where: { id: row.userId }, data: { emailVerified: now } });
      await tx.emailToken.deleteMany({ where: { userId: row.userId } });
    });
    return { ok: true, message: "Email verified. You can sign in." };
  } catch (error) {
    return fail(error);
  }
}

export async function login(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ email: emailSchema, password: z.string().min(1).max(4096), next: z.string().max(2048).optional() }).parse(input);
    const meta = await requestMeta();
    if (!(await rateLimit(`login-ip:${meta.ip}`, 60)) || !(await rateLimit(`login-account:${data.email}`))) {
      throw new ActionError("Too many sign-in attempts. Wait a few minutes.");
    }
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user || !(await verifyPassword(data.password, user.passwordHash))) {
      throw new ActionError("Email or password is incorrect.");
    }
    if (!user.active) throw new ActionError("This account is deactivated.");
    if (!user.emailVerified) {
      if (!(await rateLimit(`verify-email:${user.id}`, 3))) throw new ActionError("Please wait before requesting another verification email.");
      const send = authMailer();
      const token = newToken();
      await prisma.emailToken.create({
        data: { userId: user.id, tokenHash: token.hash, expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24) },
      });
      await send("verify", user.email, token.raw);
      return { ok: false, error: "Check your email to verify your account before signing in." };
    }
    await createSession(user.id, meta.userAgent);
    const membership = await prisma.workspaceMember.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "asc" } });
    if (membership) await setWorkspaceId(membership.workspaceId);
    redirect(safeNext(data.next) ?? (membership ? "/dashboard" : "/onboarding"));
  } catch (error) {
    if (typeof error === "object" && error && "digest" in error) throw error;
    return fail(error);
  }
}

export async function logout() {
  await clearSession();
  redirect("/login");
}

export async function forgotPassword(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ email: emailSchema }).parse(input);
    const send = authMailer();
    const { ip } = await requestMeta();
    if (!(await rateLimit(`reset-ip:${ip}`, 20)) || !(await rateLimit(`reset-account:${data.email}`, 3))) {
      return { ok: true, message: resetMessage };
    }
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (user?.active) {
      const token = newToken();
      await prisma.passwordToken.create({
        data: { userId: user.id, tokenHash: token.hash, expiresAt: new Date(Date.now() + 3_600_000) },
      });
      try {
        await send("reset", user.email, token.raw);
      } catch {
        console.error("Password reset email delivery failed.");
      }
    }
    return { ok: true, message: resetMessage };
  } catch (error) {
    return fail(error);
  }
}

export async function resetPassword(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ token: rawTokenSchema, password: passwordSchema }).parse(input);
    const row = await prisma.passwordToken.findUnique({ where: { tokenHash: hashToken(data.token) } });
    if (!row || row.expiresAt <= new Date()) throw new ActionError("This reset link is invalid or expired.");
    const passwordHash = await hashPassword(data.password);
    await prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.passwordToken.deleteMany({ where: { id: row.id, expiresAt: { gt: now } } });
      if (!count) throw new ActionError("This reset link is invalid or expired.");
      const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
      if (!user.active) throw new ActionError("This reset link is invalid or expired.");
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      await tx.passwordToken.deleteMany({ where: { userId: row.userId } });
      await tx.session.deleteMany({ where: { userId: row.userId } });
    });
    return { ok: true, message: "Password updated. Sign in with the new password." };
  } catch (error) {
    return fail(error);
  }
}

export async function changePassword(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = z.object({ current: z.string().min(1), next: passwordSchema }).parse(input);
    if (!(await verifyPassword(data.current, user.passwordHash))) throw new ActionError("Current password is incorrect.");
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(data.next) } });
    refresh();
    return { ok: true, message: "Password changed." };
  } catch (error) {
    return fail(error);
  }
}

export async function updateProfile(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = z
      .object({
        name: z.string().trim().min(2).max(80),
        title: z.string().trim().max(80).optional(),
        timezone: z.string().min(2).max(60).refine((zone) => {
          try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; }
          catch { return false; }
        }, "Choose a valid time zone."),
        language: z.enum(["en", "si"]),
        theme: z.enum(["light", "dark", "system"]),
        notifyAssign: z.boolean(),
        notifyMention: z.boolean(),
        notifyComment: z.boolean(),
        notifyDue: z.boolean(),
        notifyProject: z.boolean(),
      })
      .parse(input);
    await prisma.user.update({ where: { id: user.id }, data });
    refresh();
    return { ok: true, message: "Profile saved." };
  } catch (error) {
    return fail(error);
  }
}

export async function setTheme(theme: "light" | "dark" | "system") {
  if (!z.enum(["light", "dark", "system"]).safeParse(theme).success) return { ok: false as const };
  const user = await getCurrentUser();
  if (user) await prisma.user.update({ where: { id: user.id }, data: { theme } });
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  jar.set("velora_theme", theme, { path: "/", maxAge: 31536000, sameSite: "lax" });
  refresh();
  return { ok: true as const };
}

export async function revokeSession(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await prisma.session.deleteMany({ where: { id, userId: user.id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createWorkspace(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = z
      .object({ name: z.string().trim().min(2).max(80), description: z.string().max(400).optional() })
      .parse(input);
    const workspace = await prisma.workspace.create({
      data: {
        name: data.name,
        description: data.description ?? "",
        members: { create: { userId: user.id, role: "OWNER" } },
      },
    });
    await setWorkspaceId(workspace.id);
    await logActivity({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "workspace.create",
      entityType: "workspace",
      entityId: workspace.id,
      summary: `${user.name} created the workspace ${workspace.name}.`,
    });
    refresh();
    redirect("/dashboard");
  } catch (error) {
    if (typeof error === "object" && error && "digest" in error) throw error;
    return fail(error);
  }
}

export async function switchWorkspace(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: id, userId: user.id } },
    });
    if (!member && !user.isSuperAdmin) throw new ActionError("You are not a member of that workspace.");
    await setWorkspaceId(id);
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkspace(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can edit the workspace.");
    const data = z.object({ name: z.string().trim().min(2).max(80), description: z.string().max(400) }).parse(input);
    await prisma.workspace.update({ where: { id: ctx.workspace.id }, data });
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "workspace.update",
      entityType: "workspace",
      entityId: ctx.workspace.id,
      summary: `${ctx.user.name} updated workspace settings.`,
    });
    refresh();
    return { ok: true, message: "Workspace saved." };
  } catch (error) {
    return fail(error);
  }
}

async function createStatuses(projectId: string) {
  await prisma.workflowStatus.createMany({
    data: DEFAULT_STATUSES.map((status) => ({ ...status, projectId })),
  });
}

export async function createProject(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin && ctx.role === "VIEWER") throw new ActionError("Viewers cannot create projects.");
    const data = z
      .object({
        name: z.string().trim().min(2).max(80),
        key: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, "Use 2–6 letters for the key."),
        description: z.string().max(1000).optional(),
        template: z.enum(["scrum", "kanban", "bugs", "blank"]),
        startDate: z.string().optional(),
        dueDate: z.string().optional(),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        icon: z.string().max(4).optional(),
      })
      .parse(input);
    const project = await prisma.project.create({
      data: {
        workspaceId: ctx.workspace.id,
        name: data.name,
        key: data.key,
        description: data.description ?? "",
        template: data.template,
        color: data.color ?? "#2563eb",
        icon: data.icon || "◆",
        startDate: parseDate(data.startDate),
        dueDate: parseDate(data.dueDate),
        members: { create: { userId: ctx.user.id, role: "ADMIN" } },
      },
    });
    await createStatuses(project.id);
    const labels =
      data.template === "bugs"
        ? [["Critical", "#e11d48"], ["Regression", "#d97706"], ["Polish", "#2563eb"]]
        : data.template === "kanban"
          ? [["Design", "#7c3aed"], ["Build", "#2563eb"], ["Review", "#059669"]]
          : data.template === "scrum"
            ? [["Feature", "#2563eb"], ["Bug", "#e11d48"], ["Chore", "#64748b"]]
            : [];
    if (labels.length) {
      await prisma.label.createMany({
        data: labels.map(([name, color]) => ({ projectId: project.id, name, color })),
      });
    }
    if (data.template === "scrum") {
      await prisma.sprint.create({
        data: { projectId: project.id, name: "Sprint 1", goal: "Plan the first increment", state: "PLANNED" },
      });
    }
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "project.create",
      entityType: "project",
      entityId: project.id,
      summary: `${ctx.user.name} created project ${project.key}.`,
    });
    refresh();
    return { ok: true, id: project.id, href: `/projects/${project.id}` };
  } catch (error) {
    return fail(error);
  }
}

export async function updateProject(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        id: z.string(),
        name: z.string().trim().min(2).max(80),
        description: z.string().max(2000),
        status: z.enum(["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]),
        icon: z.string().max(4),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        startDate: z.string().nullable(),
        dueDate: z.string().nullable(),
      })
      .parse(input);
    const access = await requireProject(data.id, true);
    assertManage(access);
    await prisma.project.update({
      where: { id: data.id },
      data: {
        name: data.name,
        description: data.description,
        status: data.status,
        icon: data.icon,
        color: data.color,
        startDate: parseDate(data.startDate),
        dueDate: parseDate(data.dueDate),
      },
    });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "project.update",
      entityType: "project",
      entityId: data.id,
      summary: `${access.user.name} updated ${access.project.key}.`,
    });
    refresh();
    return { ok: true, message: "Project saved." };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteProject(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ id: z.string(), confirm: z.string() }).parse(input);
    const access = await requireProject(data.id);
    if (!access.admin && access.projectRole !== "ADMIN") throw new ActionError("Only a project admin can delete this project.");
    if (data.confirm !== access.project.key) throw new ActionError(`Type ${access.project.key} to confirm.`);
    await prisma.project.delete({ where: { id: data.id } });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "project.delete",
      entityType: "project",
      entityId: data.id,
      summary: `${access.user.name} deleted project ${access.project.key}.`,
    });
    refresh();
    redirect("/projects");
  } catch (error) {
    if (typeof error === "object" && error && "digest" in error) throw error;
    return fail(error);
  }
}

export async function addProjectMember(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({ projectId: z.string(), userId: z.string(), role: z.enum(["ADMIN", "MANAGER", "MEMBER", "VIEWER"]) })
      .parse(input);
    const access = await requireProject(data.projectId);
    assertManage(access);
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: access.workspace.id, userId: data.userId } },
      include: { user: true },
    });
    if (!member) throw new ActionError("That person is not in this workspace.");
    await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: data.projectId, userId: data.userId } },
      update: { role: data.role },
      create: { projectId: data.projectId, userId: data.userId, role: data.role },
    });
    await notifyUser({
      workspaceId: access.workspace.id,
      userId: data.userId,
      actorId: access.user.id,
      kind: "project",
      title: "Project access updated",
      body: `You are now ${data.role.toLowerCase()} on ${access.project.name}.`,
      href: `/projects/${data.projectId}`,
    });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "project.member",
      entityType: "project",
      entityId: data.projectId,
      summary: `${access.user.name} set ${member.user.name} as ${data.role.toLowerCase()} on ${access.project.key}.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeProjectMember(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ projectId: z.string(), userId: z.string() }).parse(input);
    const access = await requireProject(data.projectId);
    assertManage(access);
    if (data.userId === access.user.id) throw new ActionError("Ask another admin to remove you.");
    await prisma.projectMember.deleteMany({ where: { projectId: data.projectId, userId: data.userId } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function saveWorkflow(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        projectId: z.string(),
        statuses: z
          .array(
            z.object({
              id: z.string().optional(),
              name: z.string().trim().min(2).max(40),
              category: z.enum(["TODO", "IN_PROGRESS", "REVIEW", "TESTING", "DONE", "BLOCKED"]),
              color: z.string(),
            }),
          )
          .min(2),
      })
      .parse(input);
    const access = await requireProject(data.projectId);
    assertManage(access);
    const current = await prisma.workflowStatus.findMany({ where: { projectId: data.projectId } });
    const keep = new Set(data.statuses.map((status) => status.id).filter(Boolean) as string[]);
    for (const status of current) {
      if (keep.has(status.id)) continue;
      const count = await prisma.task.count({ where: { statusId: status.id } });
      if (count) throw new ActionError(`Move tasks out of ${status.name} before removing it.`);
      await prisma.workflowStatus.delete({ where: { id: status.id } });
    }
    for (let index = 0; index < data.statuses.length; index++) {
      const status = data.statuses[index];
      if (status.id) {
        await prisma.workflowStatus.update({
          where: { id: status.id },
          data: { name: status.name, category: status.category as StatusCategory, color: status.color, position: index },
        });
      } else {
        await prisma.workflowStatus.create({
          data: {
            projectId: data.projectId,
            name: status.name,
            category: status.category as StatusCategory,
            color: status.color,
            position: index,
          },
        });
      }
    }
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "workflow.update",
      entityType: "project",
      entityId: data.projectId,
      summary: `${access.user.name} updated the workflow for ${access.project.key}.`,
    });
    refresh();
    return { ok: true, message: "Workflow saved." };
  } catch (error) {
    return fail(error);
  }
}

const taskInput = z.object({
  projectId: z.string(),
  title: z.string().trim().min(2, "Add a title.").max(180),
  description: z.string().max(20000).optional(),
  type: z.enum(["EPIC", "STORY", "TASK", "SUBTASK", "BUG", "FEATURE"]).optional(),
  priority: z.enum(["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"]).optional(),
  statusId: z.string().optional(),
  assigneeId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  epicId: z.string().nullable().optional(),
  points: z.number().int().min(0).max(100).nullable().optional(),
  estimateMin: z.number().int().min(0).max(100000).nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export async function createTask(input: unknown): Promise<ActionResult> {
  try {
    const data = taskInput.parse(input);
    const access = await requireProject(data.projectId, true);
    const statuses = await prisma.workflowStatus.findMany({ where: { projectId: data.projectId }, orderBy: { position: "asc" } });
    const status = statuses.find((item) => item.id === data.statusId) ?? statuses[0];
    if (!status) throw new ActionError("This project has no workflow.");
    const project = await prisma.project.update({
      where: { id: data.projectId },
      data: { issueSeq: { increment: 1 } },
    });
    const count = await prisma.task.count({ where: { statusId: status.id } });
    const task = await prisma.task.create({
      data: {
        workspaceId: access.workspace.id,
        projectId: data.projectId,
        key: `${project.key}-${project.issueSeq}`,
        title: data.title,
        description: data.description ?? "",
        type: data.type ?? "TASK",
        priority: data.priority ?? "MEDIUM",
        statusId: status.id,
        assigneeId: data.assigneeId || null,
        reporterId: access.user.id,
        sprintId: data.sprintId || null,
        parentId: data.parentId || null,
        epicId: data.epicId || null,
        points: data.points ?? null,
        estimateMin: data.estimateMin ?? null,
        startDate: parseDate(data.startDate),
        dueDate: parseDate(data.dueDate),
        rank: (count + 1) * 100,
        completedAt: status.category === "DONE" ? new Date() : null,
      },
    });
    await prisma.taskWatcher.create({ data: { taskId: task.id, userId: access.user.id } }).catch(() => undefined);
    if (task.assigneeId) {
      await prisma.taskWatcher.create({ data: { taskId: task.id, userId: task.assigneeId } }).catch(() => undefined);
      await notifyUser({
        workspaceId: access.workspace.id,
        userId: task.assigneeId,
        actorId: access.user.id,
        kind: "assign",
        title: "Task assigned to you",
        body: `${task.key}: ${task.title}`,
        href: `/tasks/${task.id}`,
      });
    }
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "task.create",
      entityType: "task",
      entityId: task.id,
      summary: `${access.user.name} created ${task.key}.`,
    });
    refresh();
    return { ok: true, id: task.id, href: `/tasks/${task.id}` };
  } catch (error) {
    return fail(error);
  }
}

export async function updateTask(input: unknown): Promise<ActionResult> {
  try {
    const data = taskInput.partial().extend({ id: z.string(), labelIds: z.array(z.string()).optional() }).parse(input);
    const access = await requireTask(data.id, true);
    const patch: Prisma.TaskUpdateInput = {};
    if (data.title) patch.title = data.title;
    if (data.description !== undefined) patch.description = data.description ?? "";
    if (data.type) patch.type = data.type;
    if (data.priority) patch.priority = data.priority;
    if (data.points !== undefined) patch.points = data.points;
    if (data.estimateMin !== undefined) patch.estimateMin = data.estimateMin;
    if (data.startDate !== undefined) patch.startDate = parseDate(data.startDate);
    if (data.dueDate !== undefined) patch.dueDate = parseDate(data.dueDate);
    if (data.sprintId) patch.sprint = { connect: { id: data.sprintId } };
    else if (data.sprintId === null && access.task.sprintId) patch.sprint = { disconnect: true };
    if (data.epicId) patch.epic = { connect: { id: data.epicId } };
    else if (data.epicId === null && access.task.epicId) patch.epic = { disconnect: true };
    if (data.assigneeId) patch.assignee = { connect: { id: data.assigneeId } };
    else if (data.assigneeId === null && access.task.assigneeId) patch.assignee = { disconnect: true };
    if (data.statusId) {
      const status = await prisma.workflowStatus.findFirst({ where: { id: data.statusId, projectId: access.project.id } });
      if (!status) throw new ActionError("Unknown status.");
      patch.status = { connect: { id: status.id } };
      patch.completedAt = status.category === "DONE" ? access.task.completedAt ?? new Date() : null;
    }
    await prisma.task.update({ where: { id: data.id }, data: patch });
    if (data.labelIds) {
      await prisma.taskLabel.deleteMany({ where: { taskId: data.id } });
      if (data.labelIds.length) {
        await prisma.taskLabel.createMany({ data: data.labelIds.map((labelId) => ({ taskId: data.id, labelId })) });
      }
    }
    if (data.assigneeId && data.assigneeId !== access.task.assigneeId) {
      await notifyUser({
        workspaceId: access.workspace.id,
        userId: data.assigneeId,
        actorId: access.user.id,
        kind: "assign",
        title: "Task assigned to you",
        body: `${access.task.key}: ${data.title ?? access.task.title}`,
        href: `/tasks/${data.id}`,
      });
    }
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "task.update",
      entityType: "task",
      entityId: data.id,
      summary: `${access.user.name} updated ${access.task.key}.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function moveTask(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ taskId: z.string(), statusId: z.string(), beforeId: z.string().nullable().optional() }).parse(input);
    const access = await requireTask(data.taskId, true);
    const status = await prisma.workflowStatus.findFirst({ where: { id: data.statusId, projectId: access.project.id } });
    if (!status) throw new ActionError("That column is not on this project.");
    await prisma.$transaction(async (tx) => {
      const siblings = await tx.task.findMany({
        where: { projectId: access.project.id, statusId: status.id, id: { not: data.taskId } },
        orderBy: { rank: "asc" },
      });
      const index = data.beforeId ? siblings.findIndex((task) => task.id === data.beforeId) : siblings.length;
      const at = index < 0 ? siblings.length : index;
      const ordered = [...siblings];
      ordered.splice(at, 0, access.task);
      for (let i = 0; i < ordered.length; i++) {
        const moved = ordered[i].id === access.task.id;
        await tx.task.update({
          where: { id: ordered[i].id },
          data: {
            rank: (i + 1) * 100,
            ...(moved
              ? {
                  statusId: status.id,
                  completedAt: status.category === "DONE" ? access.task.completedAt ?? new Date() : null,
                }
              : {}),
          },
        });
      }
    });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "task.move",
      entityType: "task",
      entityId: data.taskId,
      summary: `${access.user.name} moved ${access.task.key} to ${status.name}.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function moveTaskToCategory(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        taskId: z.string(),
        category: z.enum(["TODO", "IN_PROGRESS", "REVIEW", "TESTING", "DONE", "BLOCKED"]),
        beforeId: z.string().nullable().optional(),
      })
      .parse(input);
    const access = await requireTask(data.taskId, true);
    const status = await prisma.workflowStatus.findFirst({
      where: { projectId: access.project.id, category: data.category },
      orderBy: { position: "asc" },
    });
    if (!status) throw new ActionError("This project has no column for that stage.");
    return moveTask({ taskId: data.taskId, statusId: status.id, beforeId: data.beforeId });
  } catch (error) {
    return fail(error);
  }
}

export async function bulkUpdateTasks(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        ids: z.array(z.string()).min(1),
        statusId: z.string().optional(),
        assigneeId: z.string().nullable().optional(),
        priority: z.enum(["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"]).optional(),
      })
      .parse(input);
    for (const id of data.ids) {
      const result = await updateTask({
        id,
        ...(data.statusId ? { statusId: data.statusId } : {}),
        ...(data.assigneeId !== undefined ? { assigneeId: data.assigneeId } : {}),
        ...(data.priority ? { priority: data.priority } : {}),
      });
      if (!result.ok) return result;
    }
    return { ok: true, message: "Tasks updated." };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteTask(id: string): Promise<ActionResult> {
  try {
    const access = await requireTask(id);
    if (!access.canManage && access.task.reporterId !== access.user.id) {
      throw new ActionError("You can only delete tasks you reported, unless you manage the project.");
    }
    await prisma.task.updateMany({ where: { parentId: id }, data: { parentId: null } });
    await prisma.task.updateMany({ where: { epicId: id }, data: { epicId: null } });
    await prisma.task.delete({ where: { id } });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "task.delete",
      entityType: "task",
      entityId: id,
      summary: `${access.user.name} deleted ${access.task.key}.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function bulkDeleteTasks(ids: string[]): Promise<ActionResult> {
  for (const id of ids) {
    const result = await deleteTask(id);
    if (!result.ok) return result;
  }
  return { ok: true, message: "Tasks deleted." };
}

export async function addComment(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ taskId: z.string(), body: z.string().trim().min(1).max(5000) }).parse(input);
    const access = await requireTask(data.taskId, true);
    const comment = await prisma.comment.create({
      data: { taskId: data.taskId, authorId: access.user.id, body: data.body },
    });
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: access.workspace.id },
      include: { user: true },
    });
    const people = members.map((member) => ({ id: member.user.id, name: member.user.name }));
    const watchers = await prisma.taskWatcher.findMany({ where: { taskId: data.taskId } });
    const recipients = new Set<string>(watchers.map((watcher) => watcher.userId));
    if (access.task.assigneeId) recipients.add(access.task.assigneeId);
    for (const person of mentionedPeople(data.body, people)) {
      recipients.add(person.id);
      await notifyUser({
        workspaceId: access.workspace.id,
        userId: person.id,
        actorId: access.user.id,
        kind: "mention",
        title: `${access.user.name} mentioned you`,
        body: data.body.slice(0, 140),
        href: `/tasks/${data.taskId}`,
      });
    }
    for (const userId of recipients) {
      if (mentionedPeople(data.body, people).some((person) => person.id === userId)) continue;
      await notifyUser({
        workspaceId: access.workspace.id,
        userId,
        actorId: access.user.id,
        kind: "comment",
        title: `New comment on ${access.task.key}`,
        body: data.body.slice(0, 140),
        href: `/tasks/${data.taskId}`,
      });
    }
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "comment.create",
      entityType: "task",
      entityId: data.taskId,
      summary: `${access.user.name} commented on ${access.task.key}.`,
    });
    refresh();
    return { ok: true, id: comment.id };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteComment(id: string): Promise<ActionResult> {
  try {
    const comment = await prisma.comment.findUnique({ where: { id } });
    if (!comment) throw new ActionError("Comment not found.");
    const access = await requireTask(comment.taskId);
    if (comment.authorId !== access.user.id && !access.canManage) throw new ActionError("You cannot delete this comment.");
    await prisma.comment.delete({ where: { id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addChecklist(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ taskId: z.string(), title: z.string().trim().min(1).max(180) }).parse(input);
    const access = await requireTask(data.taskId, true);
    const count = await prisma.checklistItem.count({ where: { taskId: data.taskId } });
    await prisma.checklistItem.create({ data: { taskId: data.taskId, title: data.title, position: count } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function toggleChecklist(id: string): Promise<ActionResult> {
  try {
    const item = await prisma.checklistItem.findUnique({ where: { id } });
    if (!item) throw new ActionError("Checklist item not found.");
    await requireTask(item.taskId, true);
    await prisma.checklistItem.update({ where: { id }, data: { done: !item.done } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteChecklist(id: string): Promise<ActionResult> {
  try {
    const item = await prisma.checklistItem.findUnique({ where: { id } });
    if (!item) throw new ActionError("Checklist item not found.");
    await requireTask(item.taskId, true);
    await prisma.checklistItem.delete({ where: { id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addRelation(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({ fromId: z.string(), toId: z.string(), type: z.enum(["BLOCKS", "RELATES", "DUPLICATES"]) })
      .parse(input);
    if (data.fromId === data.toId) throw new ActionError("Choose a different task.");
    await requireTask(data.fromId, true);
    await requireTask(data.toId, false);
    await prisma.taskRelation.create({ data });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteRelation(id: string): Promise<ActionResult> {
  try {
    const relation = await prisma.taskRelation.findUnique({ where: { id } });
    if (!relation) throw new ActionError("Link not found.");
    await requireTask(relation.fromId, true);
    await prisma.taskRelation.delete({ where: { id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function logTime(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ taskId: z.string(), minutes: z.number().int().min(1).max(24 * 60), note: z.string().max(200).optional() }).parse(input);
    const access = await requireTask(data.taskId, true);
    await prisma.timeEntry.create({
      data: { taskId: data.taskId, userId: access.user.id, minutes: data.minutes, note: data.note ?? "" },
    });
    await prisma.task.update({ where: { id: data.taskId }, data: { spentMin: { increment: data.minutes } } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function toggleWatch(taskId: string): Promise<ActionResult> {
  try {
    const access = await requireTask(taskId);
    const existing = await prisma.taskWatcher.findUnique({
      where: { taskId_userId: { taskId, userId: access.user.id } },
    });
    if (existing) await prisma.taskWatcher.delete({ where: { taskId_userId: { taskId, userId: access.user.id } } });
    else await prisma.taskWatcher.create({ data: { taskId, userId: access.user.id } });
    refresh();
    return { ok: true, message: existing ? "Stopped watching." : "Watching this task." };
  } catch (error) {
    return fail(error);
  }
}

export async function createLabel(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ projectId: z.string(), name: z.string().trim().min(2).max(30), color: z.string() }).parse(input);
    const access = await requireProject(data.projectId, true);
    await prisma.label.create({ data: { projectId: data.projectId, name: data.name, color: data.color } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createSprint(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        projectId: z.string(),
        name: z.string().trim().min(2).max(80),
        goal: z.string().max(400).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      })
      .parse(input);
    const access = await requireProject(data.projectId);
    assertManage(access);
    const sprint = await prisma.sprint.create({
      data: {
        projectId: data.projectId,
        name: data.name,
        goal: data.goal ?? "",
        startDate: parseDate(data.startDate),
        endDate: parseDate(data.endDate),
      },
    });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "sprint.create",
      entityType: "sprint",
      entityId: sprint.id,
      summary: `${access.user.name} created ${sprint.name}.`,
    });
    refresh();
    return { ok: true, id: sprint.id };
  } catch (error) {
    return fail(error);
  }
}

export async function startSprint(id: string): Promise<ActionResult> {
  try {
    const sprint = await prisma.sprint.findUnique({ where: { id } });
    if (!sprint) throw new ActionError("Sprint not found.");
    const access = await requireProject(sprint.projectId);
    assertManage(access);
    const active = await prisma.sprint.findFirst({ where: { projectId: sprint.projectId, state: "ACTIVE" } });
    if (active) throw new ActionError("Close the active sprint before starting another.");
    await prisma.sprint.update({
      where: { id },
      data: {
        state: "ACTIVE",
        startDate: sprint.startDate ?? new Date(),
        endDate: sprint.endDate ?? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "sprint.start",
      entityType: "sprint",
      entityId: id,
      summary: `${access.user.name} started ${sprint.name}.`,
    });
    refresh();
    return { ok: true, message: "Sprint started." };
  } catch (error) {
    return fail(error);
  }
}

export async function closeSprint(id: string): Promise<ActionResult> {
  try {
    const sprint = await prisma.sprint.findUnique({ where: { id }, include: { tasks: { include: { status: true } } } });
    if (!sprint) throw new ActionError("Sprint not found.");
    const access = await requireProject(sprint.projectId);
    assertManage(access);
    const unfinished = sprint.tasks.filter((task) => task.status.category !== "DONE").map((task) => task.id);
    await prisma.sprint.update({ where: { id }, data: { state: "CLOSED", endDate: new Date() } });
    if (unfinished.length) {
      await prisma.task.updateMany({ where: { id: { in: unfinished } }, data: { sprintId: null } });
    }
    await logActivity({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "sprint.close",
      entityType: "sprint",
      entityId: id,
      summary: `${access.user.name} closed ${sprint.name}. Unfinished work returned to the backlog.`,
    });
    refresh();
    return { ok: true, message: "Sprint closed." };
  } catch (error) {
    return fail(error);
  }
}

export async function createMilestone(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ projectId: z.string(), name: z.string().trim().min(2).max(80), date: z.string(), description: z.string().max(300).optional() }).parse(input);
    const access = await requireProject(data.projectId);
    assertManage(access);
    const date = parseDate(data.date);
    if (!date) throw new ActionError("Choose a date.");
    await prisma.milestone.create({ data: { projectId: data.projectId, name: data.name, date, description: data.description ?? "" } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteMilestone(id: string): Promise<ActionResult> {
  try {
    const milestone = await prisma.milestone.findUnique({ where: { id } });
    if (!milestone) throw new ActionError("Milestone not found.");
    const access = await requireProject(milestone.projectId);
    assertManage(access);
    await prisma.milestone.delete({ where: { id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function saveFilter(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    const data = z.object({ name: z.string().trim().min(2).max(40), query: z.string().max(500) }).parse(input);
    await prisma.savedFilter.create({ data: { workspaceId: ctx.workspace.id, userId: ctx.user.id, name: data.name, query: data.query } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteFilter(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await prisma.savedFilter.deleteMany({ where: { id, userId: user.id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function inviteMember(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can invite people.");
    const data = z.object({ email: emailSchema, role: z.enum(["ADMIN", "MEMBER", "VIEWER"]) }).parse(input);
    const existingUser = await prisma.user.findUnique({ where: { email: data.email } });
    if (existingUser) {
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: ctx.workspace.id, userId: existingUser.id } },
      });
      if (member) throw new ActionError("That person is already in the workspace.");
    }
    const token = newToken();
    await prisma.invitation.create({
      data: {
        workspaceId: ctx.workspace.id,
        email: data.email,
        role: data.role as WorkspaceRole,
        tokenHash: token.hash,
        invitedById: ctx.user.id,
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "invite.create",
      entityType: "invitation",
      entityId: data.email,
      summary: `${ctx.user.name} invited ${data.email} as ${data.role.toLowerCase()}.`,
    });
    refresh();
    return { ok: true, message: "Invitation created. Share the link with the invited person.", href: `/invite?token=${token.raw}` };
  } catch (error) {
    return fail(error);
  }
}

export async function acceptInvite(token: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (!rawTokenSchema.safeParse(token).success || !user.emailVerified) throw new ActionError("This invitation is no longer valid.");
    const invite = await prisma.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: { workspace: true, invitedBy: true } });
    if (!invite || invite.status !== "PENDING" || invite.expiresAt < new Date()) throw new ActionError("This invitation is no longer valid.");
    if (user.email !== invite.email) throw new ActionError(`Sign in as ${invite.email} to accept this invitation.`);
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.invitation.updateMany({
        where: { id: invite.id, status: "PENDING", expiresAt: { gt: new Date() } },
        data: { status: "ACCEPTED" },
      });
      if (!count) throw new ActionError("This invitation is no longer valid.");
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } },
        update: {},
        create: { workspaceId: invite.workspaceId, userId: user.id, role: invite.role },
      });
    });
    await notifyUser({
      workspaceId: invite.workspaceId,
      userId: invite.invitedById,
      actorId: user.id,
      kind: "project",
      title: "Invitation accepted",
      body: `${user.name} joined ${invite.workspace.name}.`,
      href: "/users",
    });
    await setWorkspaceId(invite.workspaceId);
    await logActivity({
      workspaceId: invite.workspaceId,
      actorId: user.id,
      action: "invite.accept",
      entityType: "workspace",
      entityId: invite.workspaceId,
      summary: `${user.name} accepted an invitation to ${invite.workspace.name}.`,
    });
    refresh();
    redirect("/dashboard");
  } catch (error) {
    if (typeof error === "object" && error && "digest" in error) throw error;
    return fail(error);
  }
}

export async function revokeInvite(id: string): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can revoke invitations.");
    await prisma.invitation.updateMany({ where: { id, workspaceId: ctx.workspace.id, status: "PENDING" }, data: { status: "REVOKED" } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createUser(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can create users.");
    const data = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: emailSchema,
        password: passwordSchema,
        role: z.enum(["ADMIN", "MEMBER", "VIEWER"]),
      })
      .parse(input);
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) throw new ActionError("That email already has an account. Invite the user to join the workspace.");
    const send = authMailer();
    const token = newToken();
    const user = await prisma.user.create({
        data: {
          name: data.name,
          email: data.email,
          passwordHash: await hashPassword(data.password),
          memberships: { create: { workspaceId: ctx.workspace.id, role: data.role } },
          emailTokens: { create: { tokenHash: token.hash, expiresAt: new Date(Date.now() + 86_400_000) } },
        },
    });
    await send("verify", user.email, token.raw);
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "user.create",
      entityType: "user",
      entityId: user.id,
      summary: `${ctx.user.name} added ${user.email} as ${data.role.toLowerCase()}.`,
    });
    refresh();
    return { ok: true, message: "User added to the workspace." };
  } catch (error) {
    return fail(error);
  }
}

export async function setMemberRole(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can change roles.");
    const data = z.object({ userId: z.string(), role: z.enum(["OWNER", "ADMIN", "MEMBER", "VIEWER"]) }).parse(input);
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: ctx.workspace.id, userId: data.userId } },
    });
    if (!member) throw new ActionError("Member not found.");
    if (member.role === "OWNER" && data.role !== "OWNER") await assertLastOwner(ctx.workspace.id, data.userId);
    await prisma.workspaceMember.update({ where: { id: member.id }, data: { role: data.role } });
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "user.role",
      entityType: "user",
      entityId: data.userId,
      summary: `${ctx.user.name} changed a member role to ${data.role.toLowerCase()}.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function setUserActive(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can change account access.");
    const data = z.object({ userId: z.string(), active: z.boolean() }).parse(input);
    if (data.userId === ctx.user.id) throw new ActionError("You cannot deactivate your own account.");
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: ctx.workspace.id, userId: data.userId } },
    });
    if (!member && !ctx.user.isSuperAdmin) throw new ActionError("That user is outside this workspace.");
    await prisma.user.update({ where: { id: data.userId }, data: { active: data.active } });
    if (!data.active) await prisma.session.deleteMany({ where: { userId: data.userId } });
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: data.active ? "user.reactivate" : "user.deactivate",
      entityType: "user",
      entityId: data.userId,
      summary: `${ctx.user.name} ${data.active ? "reactivated" : "deactivated"} a user.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeMember(userId: string): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (!ctx.admin) throw new ActionError("Only organization admins can remove members.");
    if (userId === ctx.user.id) throw new ActionError("You cannot remove yourself.");
    await assertLastOwner(ctx.workspace.id, userId);
    const projects = await prisma.project.findMany({ where: { workspaceId: ctx.workspace.id }, select: { id: true } });
    await prisma.projectMember.deleteMany({ where: { userId, projectId: { in: projects.map((project) => project.id) } } });
    await prisma.workspaceMember.deleteMany({ where: { workspaceId: ctx.workspace.id, userId } });
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "user.remove",
      entityType: "user",
      entityId: userId,
      summary: `${ctx.user.name} removed a member from the workspace.`,
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createTeam(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    if (ctx.role === "VIEWER") throw new ActionError("Viewers cannot create teams.");
    const data = z.object({ name: z.string().trim().min(2).max(60), description: z.string().max(300).optional() }).parse(input);
    const team = await prisma.team.create({
      data: { workspaceId: ctx.workspace.id, name: data.name, description: data.description ?? "", members: { create: { userId: ctx.user.id } } },
    });
    refresh();
    return { ok: true, id: team.id };
  } catch (error) {
    return fail(error);
  }
}

export async function addTeamMember(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ teamId: z.string(), userId: z.string() }).parse(input);
    const ctx = await getContext();
    const team = await prisma.team.findFirst({ where: { id: data.teamId, workspaceId: ctx.workspace.id } });
    if (!team) throw new ActionError("Team not found.");
    if (ctx.role === "VIEWER") throw new ActionError("Viewers cannot edit teams.");
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: ctx.workspace.id, userId: data.userId } },
    });
    if (!member) throw new ActionError("That user is outside this workspace.");
    await prisma.teamMember.upsert({
      where: { teamId_userId: { teamId: data.teamId, userId: data.userId } },
      create: { teamId: data.teamId, userId: data.userId },
      update: {},
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeTeamMember(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ teamId: z.string(), userId: z.string() }).parse(input);
    const ctx = await getContext();
    if (ctx.role === "VIEWER") throw new ActionError("Viewers cannot edit teams.");
    await prisma.teamMember.deleteMany({ where: { teamId: data.teamId, userId: data.userId, team: { workspaceId: ctx.workspace.id } } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function markNotification(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function markAllNotifications(): Promise<ActionResult> {
  try {
    const ctx = await getContext();
    await prisma.notification.updateMany({
      where: { userId: ctx.user.id, workspaceId: ctx.workspace.id, readAt: null },
      data: { readAt: new Date() },
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function searchWorkspace(query: string) {
  const ctx = await getContext();
  const { searchWorkspace: search } = await import("./data");
  return search(ctx, query);
}

export async function deleteAttachment(id: string): Promise<ActionResult> {
  try {
    const attachment = await prisma.attachment.findUnique({ where: { id } });
    if (!attachment) throw new ActionError("Attachment not found.");
    await requireTask(attachment.taskId, true);
    await prisma.attachment.delete({ where: { id } });
    refresh();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}
