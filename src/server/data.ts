import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import type { AppContext } from "./context";
import { visibleProjectIds } from "./context";
import type { SprintDTO, TaskDTO } from "@/lib/types";
import { pointsOf } from "@/lib/utils";

const taskInclude = {
  status: true,
  assignee: true,
  reporter: true,
  project: true,
  sprint: true,
  labels: { include: { label: true } },
} satisfies Prisma.TaskInclude;

export type TaskRecord = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

export function mapTask(task: TaskRecord): TaskDTO {
  return {
    id: task.id,
    key: task.key,
    title: task.title,
    description: task.description,
    type: task.type,
    priority: task.priority,
    statusId: task.statusId,
    statusName: task.status.name,
    category: task.status.category,
    assigneeId: task.assigneeId,
    assigneeName: task.assignee?.name ?? null,
    reporterId: task.reporterId,
    reporterName: task.reporter.name,
    projectId: task.projectId,
    projectKey: task.project.key,
    projectName: task.project.name,
    projectColor: task.project.color,
    sprintId: task.sprintId,
    sprintName: task.sprint?.name ?? null,
    epicId: task.epicId,
    parentId: task.parentId,
    startDate: task.startDate?.toISOString() ?? null,
    dueDate: task.dueDate?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    points: task.points,
    estimateMin: task.estimateMin,
    spentMin: task.spentMin,
    rank: task.rank,
    labels: task.labels.map((item) => ({
      id: item.label.id,
      name: item.label.name,
      color: item.label.color,
    })),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export async function loadTasks(where: Prisma.TaskWhereInput) {
  const rows = await prisma.task.findMany({
    where,
    include: taskInclude,
    orderBy: [{ rank: "asc" }, { updatedAt: "desc" }],
  });
  return rows.map(mapTask);
}

export async function tasksForContext(ctx: AppContext, extra: Prisma.TaskWhereInput = {}) {
  const ids = await visibleProjectIds(ctx);
  return loadTasks({ AND: [{ workspaceId: ctx.workspace.id, projectId: { in: ids } }, extra] });
}

export async function shellData(ctx: AppContext) {
  const ids = await visibleProjectIds(ctx);
  const [projects, members, notifications, unread, teams] = await Promise.all([
    prisma.project.findMany({
      where: { id: { in: ids }, status: { not: "ARCHIVED" } },
      include: { statuses: { orderBy: { position: "asc" } } },
      orderBy: { name: "asc" },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: ctx.workspace.id },
      include: { user: true },
      orderBy: { user: { name: "asc" } },
    }),
    prisma.notification.findMany({
      where: { userId: ctx.user.id, workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.notification.count({
      where: { userId: ctx.user.id, workspaceId: ctx.workspace.id, readAt: null },
    }),
    prisma.team.findMany({
      where: { workspaceId: ctx.workspace.id },
      include: { members: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    projects: projects.map((project) => ({
      id: project.id,
      key: project.key,
      name: project.name,
      color: project.color,
      icon: project.icon,
      statuses: project.statuses.map((status) => ({
        id: status.id,
        name: status.name,
        category: status.category,
      })),
    })),
    members: members.map((member) => ({
      id: member.user.id,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
      title: member.user.title,
      role: member.role,
      active: member.user.active,
    })),
    teams: teams.map((team) => ({ id: team.id, name: team.name, count: team.members.length })),
    notifications: notifications.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      href: item.href,
      read: Boolean(item.readAt),
      createdAt: item.createdAt.toISOString(),
    })),
    unread,
  };
}

export async function dashboardData(ctx: AppContext) {
  const tasks = await tasksForContext(ctx);
  const projects = await prisma.project.findMany({
    where: { workspaceId: ctx.workspace.id, id: { in: await visibleProjectIds(ctx) } },
  });
  const now = Date.now();
  const mine = tasks.filter((task) => task.assigneeId === ctx.user.id && !task.completedAt);
  const overdue = tasks.filter((task) => task.dueDate && !task.completedAt && new Date(task.dueDate).getTime() < now);
  const activeProjects = projects.filter((project) => project.status === "ACTIVE");
  const done = tasks.filter((task) => task.completedAt);
  const weeks = Array.from({ length: 8 }, (_, index) => {
    const start = new Date();
    start.setUTCDate(start.getUTCDate() - (7 - index) * 7);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7);
    const label = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(start);
    const completed = done.filter((task) => {
      const time = new Date(task.completedAt!).getTime();
      return time >= start.getTime() && time < end.getTime();
    }).length;
    return { label, completed };
  });
  const byStatus = ["TODO", "IN_PROGRESS", "REVIEW", "TESTING", "DONE", "BLOCKED"].map((category) => ({
    name: category === "IN_PROGRESS" ? "Progress" : category[0] + category.slice(1).toLowerCase().replace("_", " "),
    value: tasks.filter((task) => task.category === category).length,
  }));
  const workloadMap = new Map<string, number>();
  for (const task of tasks.filter((item) => !item.completedAt)) {
    const name = task.assigneeName ?? "Unassigned";
    workloadMap.set(name, (workloadMap.get(name) ?? 0) + 1);
  }
  const activity = await prisma.activityLog.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: { actor: true },
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  const upcoming = tasks
    .filter((task) => task.dueDate && !task.completedAt)
    .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime())
    .slice(0, 5);
  const sprint = await activeSprintProgress(ctx);
  return {
    totalProjects: projects.length,
    activeProjects: activeProjects.length,
    totalTasks: tasks.length,
    completedTasks: done.length,
    overdue: overdue.length,
    mine: mine.length,
    weeks,
    byStatus,
    workload: [...workloadMap.entries()].map(([name, value]) => ({ name, value })),
    activity: activity.map((item) => ({
      id: item.id,
      summary: item.summary,
      actor: item.actor?.name ?? "System",
      createdAt: item.createdAt.toISOString(),
    })),
    upcoming,
    sprint,
  };
}

async function activeSprintProgress(ctx: AppContext) {
  const ids = await visibleProjectIds(ctx);
  const sprint = await prisma.sprint.findFirst({
    where: { projectId: { in: ids }, state: "ACTIVE" },
    include: { tasks: { include: { status: true } }, project: true },
  });
  if (!sprint) return null;
  const total = sprint.tasks.reduce((sum, task) => sum + pointsOf(task.points), 0);
  const done = sprint.tasks
    .filter((task) => task.status.category === "DONE")
    .reduce((sum, task) => sum + pointsOf(task.points), 0);
  return {
    id: sprint.id,
    name: sprint.name,
    project: sprint.project.name,
    goal: sprint.goal,
    total,
    done,
    startDate: sprint.startDate?.toISOString() ?? null,
    endDate: sprint.endDate?.toISOString() ?? null,
  };
}

export async function sprintBoards(ctx: AppContext): Promise<SprintDTO[]> {
  const ids = await visibleProjectIds(ctx);
  const sprints = await prisma.sprint.findMany({
    where: { projectId: { in: ids } },
    include: { project: true, tasks: { include: { status: true } } },
    orderBy: { createdAt: "desc" },
  });
  return sprints.map((sprint) => ({
    id: sprint.id,
    projectId: sprint.projectId,
    projectName: sprint.project.name,
    projectKey: sprint.project.key,
    name: sprint.name,
    goal: sprint.goal,
    state: sprint.state,
    startDate: sprint.startDate?.toISOString() ?? null,
    endDate: sprint.endDate?.toISOString() ?? null,
    taskCount: sprint.tasks.length,
    doneCount: sprint.tasks.filter((task) => task.status.category === "DONE").length,
    points: sprint.tasks.reduce((sum, task) => sum + pointsOf(task.points), 0),
    donePoints: sprint.tasks
      .filter((task) => task.status.category === "DONE")
      .reduce((sum, task) => sum + pointsOf(task.points), 0),
  }));
}

export async function searchWorkspace(ctx: AppContext, q: string) {
  const query = q.trim();
  if (query.length < 2) return { projects: [], tasks: [], users: [], teams: [], comments: [] };
  const ids = await visibleProjectIds(ctx);
  const [projects, tasks, users, teams, comments] = await Promise.all([
    prisma.project.findMany({
      where: {
        id: { in: ids },
        OR: [{ name: { contains: query } }, { key: { contains: query } }],
      },
      take: 6,
    }),
    prisma.task.findMany({
      where: {
        projectId: { in: ids },
        OR: [{ title: { contains: query } }, { key: { contains: query } }],
      },
      include: { project: true },
      take: 8,
    }),
    prisma.workspaceMember.findMany({
      where: {
        workspaceId: ctx.workspace.id,
        OR: [{ user: { name: { contains: query } } }, { user: { email: { contains: query } } }],
      },
      include: { user: true },
      take: 6,
    }),
    prisma.team.findMany({
      where: { workspaceId: ctx.workspace.id, name: { contains: query } },
      take: 6,
    }),
    prisma.comment.findMany({
      where: { body: { contains: query }, task: { projectId: { in: ids } } },
      include: { task: true, author: true },
      take: 6,
    }),
  ]);
  return {
    projects: projects.map((project) => ({ id: project.id, label: `${project.key} · ${project.name}`, href: `/projects/${project.id}` })),
    tasks: tasks.map((task) => ({ id: task.id, label: `${task.key} · ${task.title}`, href: `/tasks/${task.id}` })),
    users: users.map((member) => ({ id: member.user.id, label: member.user.name, href: "/users" })),
    teams: teams.map((team) => ({ id: team.id, label: team.name, href: "/teams" })),
    comments: comments.map((comment) => ({
      id: comment.id,
      label: `${comment.author.name}: ${comment.body.slice(0, 80)}`,
      href: `/tasks/${comment.taskId}`,
    })),
  };
}

export async function projectBundle(projectId: string) {
  const { requireProject } = await import("./context");
  const access = await requireProject(projectId);
  const [statuses, sprints, labels, members, tasks, milestones] = await Promise.all([
    prisma.workflowStatus.findMany({ where: { projectId }, orderBy: { position: "asc" } }),
    prisma.sprint.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } }),
    prisma.label.findMany({ where: { projectId }, orderBy: { name: "asc" } }),
    prisma.projectMember.findMany({ where: { projectId }, include: { user: true } }),
    loadTasks({ projectId }),
    prisma.milestone.findMany({ where: { projectId }, orderBy: { date: "asc" } }),
  ]);
  const total = tasks.length || 1;
  const done = tasks.filter((task) => task.completedAt).length;
  return {
    canWrite: access.canWrite,
    canManage: access.canManage,
    project: {
      id: access.project.id,
      key: access.project.key,
      name: access.project.name,
      description: access.project.description,
      icon: access.project.icon,
      color: access.project.color,
      status: access.project.status,
      template: access.project.template,
      startDate: access.project.startDate?.toISOString() ?? null,
      dueDate: access.project.dueDate?.toISOString() ?? null,
      progress: Math.round((done / total) * 100),
    },
    statuses: statuses.map((status) => ({
      id: status.id,
      name: status.name,
      category: status.category,
      color: status.color,
      position: status.position,
      projectId: status.projectId,
    })),
    sprints: sprints.map((sprint) => ({
      id: sprint.id,
      name: sprint.name,
      goal: sprint.goal,
      state: sprint.state,
      startDate: sprint.startDate?.toISOString() ?? null,
      endDate: sprint.endDate?.toISOString() ?? null,
    })),
    labels: labels.map((label) => ({ id: label.id, name: label.name, color: label.color })),
    members: members.map((member) => ({
      id: member.user.id,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
      title: member.user.title,
      role: member.role,
    })),
    tasks,
    milestones: milestones.map((milestone) => ({
      id: milestone.id,
      name: milestone.name,
      date: milestone.date.toISOString(),
      description: milestone.description,
    })),
  };
}

export async function taskDetail(taskId: string) {
  const { requireTask } = await import("./context");
  const access = await requireTask(taskId);
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      ...taskInclude,
      comments: { include: { author: true }, orderBy: { createdAt: "asc" } },
      checklist: { orderBy: { position: "asc" } },
      children: { include: taskInclude },
      attachments: { include: { file: true } },
      watchers: { include: { user: true } },
      timeEntries: { include: { user: true }, orderBy: { createdAt: "desc" } },
      relationsFrom: { include: { to: true } },
      relationsTo: { include: { from: true } },
    },
  });
  if (!task) throw new Error("Task not found.");
  const [statuses, sprints, labels, members, epics, activity] = await Promise.all([
    prisma.workflowStatus.findMany({ where: { projectId: task.projectId }, orderBy: { position: "asc" } }),
    prisma.sprint.findMany({ where: { projectId: task.projectId }, orderBy: { createdAt: "asc" } }),
    prisma.label.findMany({ where: { projectId: task.projectId } }),
    prisma.projectMember.findMany({ where: { projectId: task.projectId }, include: { user: true } }),
    prisma.task.findMany({ where: { projectId: task.projectId, type: "EPIC", id: { not: taskId } } }),
    prisma.activityLog.findMany({
      where: { workspaceId: task.workspaceId, entityId: taskId },
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);
  const siblings = await loadTasks({ projectId: task.projectId, id: { not: taskId } });
  return {
    canWrite: access.canWrite,
    canManage: access.canManage,
    task: mapTask(task),
    comments: task.comments.map((comment) => ({
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
      author: comment.author.name,
      authorId: comment.authorId,
    })),
    checklist: task.checklist.map((item) => ({ id: item.id, title: item.title, done: item.done })),
    subtasks: task.children.map(mapTask),
    attachments: task.attachments.map((item) => ({
      id: item.id,
      name: item.file.filename,
      href: `/api/files/${item.file.id}`,
      size: item.file.size,
    })),
    watchers: task.watchers.map((watcher) => watcher.user.name),
    watching: task.watchers.some((watcher) => watcher.userId === access.user.id),
    timeEntries: task.timeEntries.map((entry) => ({
      id: entry.id,
      minutes: entry.minutes,
      note: entry.note,
      name: entry.user.name,
      createdAt: entry.createdAt.toISOString(),
    })),
    relations: [
      ...task.relationsFrom.map((relation) => ({ id: relation.id, type: relation.type, key: relation.to.key, title: relation.to.title, href: `/tasks/${relation.to.id}` })),
      ...task.relationsTo.map((relation) => ({ id: relation.id, type: relation.type, key: relation.from.key, title: relation.from.title, href: `/tasks/${relation.from.id}` })),
    ],
    statuses: statuses.map((status) => ({ id: status.id, name: status.name, category: status.category })),
    sprints: sprints.map((sprint) => ({ id: sprint.id, name: sprint.name, state: sprint.state })),
    labels: labels.map((label) => ({ id: label.id, name: label.name, color: label.color })),
    members: members.map((member) => ({ id: member.user.id, name: member.user.name })),
    epics: epics.map((epic) => ({ id: epic.id, key: epic.key, title: epic.title })),
    siblings: siblings.map((item) => ({ id: item.id, key: item.key, title: item.title })),
    activity: activity.map((item) => ({
      id: item.id,
      summary: item.summary,
      createdAt: item.createdAt.toISOString(),
    })),
  };
}

export async function remindDueTasks(ctx: AppContext) {
  if (!ctx.user.notifyDue) return;
  const soon = new Date(Date.now() + 36 * 60 * 60 * 1000);
  const tasks = await prisma.task.findMany({
    where: {
      workspaceId: ctx.workspace.id,
      assigneeId: ctx.user.id,
      completedAt: null,
      dueDate: { lte: soon },
    },
  });
  for (const task of tasks) {
    const existing = await prisma.notification.findFirst({
      where: {
        userId: ctx.user.id,
        href: `/tasks/${task.id}`,
        title: "Deadline approaching",
        createdAt: { gte: new Date(Date.now() - 20 * 60 * 60 * 1000) },
      },
    });
    if (existing) continue;
    await prisma.notification.create({
      data: {
        workspaceId: ctx.workspace.id,
        userId: ctx.user.id,
        title: "Deadline approaching",
        body: `${task.key} is due ${task.dueDate ? task.dueDate.toISOString().slice(0, 10) : "soon"}.`,
        href: `/tasks/${task.id}`,
      },
    });
  }
}
