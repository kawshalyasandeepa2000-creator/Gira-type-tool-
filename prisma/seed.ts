import { createHash, randomBytes } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { PrismaClient, type Priority, type StatusCategory, type TaskType } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const STATUSES: { name: string; category: StatusCategory; color: string }[] = [
  { name: "To Do", category: "TODO", color: "#64748b" },
  { name: "In Progress", category: "IN_PROGRESS", color: "#2563eb" },
  { name: "In Review", category: "REVIEW", color: "#7c3aed" },
  { name: "Testing", category: "TESTING", color: "#d97706" },
  { name: "Done", category: "DONE", color: "#059669" },
  { name: "Blocked", category: "BLOCKED", color: "#e11d48" },
];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Use demo seed only in development.");
  const password = process.env.VELORA_DEMO_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error("Set VELORA_DEMO_PASSWORD to a disposable password of at least 12 characters and at most 72 bytes.");
  }
  if (await prisma.user.count() || await prisma.workspace.count()) {
    throw new Error("Use an empty database for the demo seed.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const maya = await prisma.user.create({
    data: {
      name: "Maya Fernando",
      email: "maya@velora.app",
      title: "Product lead",
      passwordHash,
      emailVerified: new Date(),
      isSuperAdmin: true,
      timezone: "Asia/Colombo",
    },
  });
  const leo = await prisma.user.create({
    data: {
      name: "Leo Perera",
      email: "leo@velora.app",
      title: "Engineer",
      passwordHash,
      emailVerified: new Date(),
      timezone: "Asia/Colombo",
    },
  });
  const noor = await prisma.user.create({
    data: {
      name: "Noor Silva",
      email: "noor@velora.app",
      title: "Stakeholder",
      passwordHash,
      emailVerified: new Date(),
      timezone: "Asia/Colombo",
    },
  });
  const workspace = await prisma.workspace.create({
    data: {
      name: "Helio Labs",
      description: "Product studio shipping the public site and companion app.",
      members: {
        create: [
          { userId: maya.id, role: "OWNER" },
          { userId: leo.id, role: "MEMBER" },
          { userId: noor.id, role: "VIEWER" },
        ],
      },
    },
  });
  const team = await prisma.team.create({
    data: {
      workspaceId: workspace.id,
      name: "Product",
      description: "Design, engineering, and release.",
      members: { create: [{ userId: maya.id }, { userId: leo.id }, { userId: noor.id }] },
    },
  });
  const web = await makeProject(workspace.id, "WEB", "Marketing site", "Public site, content, and launch checklist.", "#2563eb", "◈", maya.id, leo.id, noor.id);
  const app = await makeProject(workspace.id, "APP", "Companion app", "Mobile companion for the same release.", "#7c3aed", "✦", maya.id, leo.id, noor.id);
  const closed = await prisma.sprint.create({
    data: {
      projectId: web.id,
      name: "Sprint 13",
      goal: "Ship the content foundation",
      state: "CLOSED",
      startDate: new Date("2026-11-17T12:00:00.000Z"),
      endDate: new Date("2026-11-28T12:00:00.000Z"),
    },
  });
  const active = await prisma.sprint.create({
    data: {
      projectId: web.id,
      name: "Sprint 14",
      goal: "Launch the marketing site",
      state: "ACTIVE",
      startDate: new Date("2026-12-01T12:00:00.000Z"),
      endDate: new Date("2026-12-12T12:00:00.000Z"),
    },
  });
  await prisma.sprint.create({
    data: { projectId: web.id, name: "Sprint 15", goal: "Post-launch polish", state: "PLANNED" },
  });
  const design = await prisma.label.create({ data: { projectId: web.id, name: "Design", color: "#7c3aed" } });
  const api = await prisma.label.create({ data: { projectId: web.id, name: "API", color: "#2563eb" } });
  const bug = await prisma.label.create({ data: { projectId: web.id, name: "Bug", color: "#e11d48" } });

  const specs: Spec[] = [
    { project: web, title: "Content model for landing pages", type: "STORY", category: "DONE", priority: "HIGH", assignee: leo.id, points: 5, sprint: closed.id, completedAt: "2026-11-20", labels: [api.id] },
    { project: web, title: "Editorial workflow", type: "STORY", category: "DONE", priority: "MEDIUM", assignee: maya.id, points: 3, sprint: closed.id, completedAt: "2026-11-24", labels: [design.id] },
    { project: web, title: "Analytics baseline", type: "TASK", category: "DONE", priority: "LOW", assignee: leo.id, points: 2, sprint: closed.id, completedAt: "2026-11-27" },
    { project: web, title: "Rewrite the hero and proof section", type: "STORY", category: "IN_PROGRESS", priority: "HIGH", assignee: maya.id, points: 5, sprint: active.id, due: "2026-12-08", labels: [design.id] },
    { project: web, title: "Pricing page still uses placeholder rates", type: "BUG", category: "TODO", priority: "HIGHEST", assignee: leo.id, points: 3, sprint: active.id, due: "2026-12-06", labels: [bug.id] },
    { project: web, title: "Connect the contact form to the inbox", type: "TASK", category: "IN_PROGRESS", priority: "HIGH", assignee: leo.id, points: 5, sprint: active.id, due: "2026-12-09", labels: [api.id] },
    { project: web, title: "Review case-study photography", type: "TASK", category: "REVIEW", priority: "MEDIUM", assignee: noor.id, points: 2, sprint: active.id, due: "2026-12-10", labels: [design.id] },
    { project: web, title: "Cross-browser pass on the nav", type: "TASK", category: "TESTING", priority: "MEDIUM", assignee: leo.id, points: 3, sprint: active.id, due: "2026-12-11" },
    { project: web, title: "Publish the launch checklist", type: "STORY", category: "DONE", priority: "MEDIUM", assignee: maya.id, points: 2, sprint: active.id, completedAt: "2026-12-04" },
    { project: web, title: "Legal review is blocking the footer", type: "BUG", category: "BLOCKED", priority: "HIGH", assignee: maya.id, points: 1, sprint: active.id, due: "2026-12-03" },
    { project: web, title: "Add customer logos strip", type: "FEATURE", category: "TODO", priority: "LOW", assignee: null, points: 2, sprint: active.id },
    { project: web, title: "Careers page", type: "STORY", category: "TODO", priority: "LOW", assignee: null, points: 5, sprint: null },
    { project: web, title: "Blog index and article template", type: "EPIC", category: "TODO", priority: "MEDIUM", assignee: maya.id, points: 8, sprint: null },
    { project: app, title: "Sign-in screen", type: "STORY", category: "IN_PROGRESS", priority: "HIGH", assignee: leo.id, points: 5, sprint: null, due: "2026-12-15" },
    { project: app, title: "Push notification permission", type: "TASK", category: "TODO", priority: "MEDIUM", assignee: leo.id, points: 3, sprint: null },
    { project: app, title: "Offline empty state", type: "BUG", category: "TODO", priority: "HIGH", assignee: maya.id, points: 2, sprint: null, due: "2026-12-02" },
  ];

  const created = [];
  for (const spec of specs) created.push(await addTask(workspace.id, spec));
  const hero = created[3];
  if (hero) {
    await prisma.checklistItem.createMany({
      data: [
        { taskId: hero.id, title: "Replace headline", done: true, position: 0 },
        { taskId: hero.id, title: "Crop the product still", done: false, position: 1 },
        { taskId: hero.id, title: "Check contrast on mobile", done: false, position: 2 },
      ],
    });
    await prisma.comment.create({
      data: {
        taskId: hero.id,
        authorId: maya.id,
        body: "@Leo Perera the second line still wraps under the portrait. Can you check the hero spacing?",
      },
    });
    await prisma.taskWatcher.createMany({ data: [{ taskId: hero.id, userId: maya.id }, { taskId: hero.id, userId: leo.id }] });
    await prisma.timeEntry.create({ data: { taskId: hero.id, userId: leo.id, minutes: 90, note: "Layout pass" } });
    await prisma.task.update({ where: { id: hero.id }, data: { spentMin: 90, estimateMin: 240 } });
    await prisma.notification.create({
      data: {
        workspaceId: workspace.id,
        userId: leo.id,
        title: "Maya Fernando mentioned you",
        body: "Can you check the hero spacing?",
        href: `/tasks/${hero.id}`,
      },
    });
    await mkdir(path.join(process.cwd(), "storage"), { recursive: true });
    await writeFile(path.join(process.cwd(), "storage", "kickoff.txt"), "Helio Labs launch notes\nKeep the hero to two lines.\n");
    const file = await prisma.storedFile.create({
      data: { uploaderId: maya.id, filename: "kickoff.txt", storedName: "kickoff.txt", mimeType: "text/plain", size: 52 },
    });
    await prisma.attachment.create({ data: { taskId: hero.id, fileId: file.id } });
  }
  await prisma.milestone.create({
    data: { projectId: web.id, name: "Public launch", date: new Date("2026-12-12T12:00:00.000Z"), description: "Marketing site goes live." },
  });
  await prisma.notification.create({
    data: {
      workspaceId: workspace.id,
      userId: maya.id,
      title: "Deadline approaching",
      body: "Legal review is blocking the footer.",
      href: hero ? `/tasks/${created[9]?.id}` : "/dashboard",
    },
  });
  await prisma.activityLog.createMany({
    data: [
      { workspaceId: workspace.id, actorId: maya.id, action: "workspace.create", entityType: "workspace", entityId: workspace.id, summary: "Maya Fernando created the Helio Labs workspace.", createdAt: new Date("2026-11-16T12:00:00.000Z") },
      { workspaceId: workspace.id, actorId: leo.id, action: "task.move", entityType: "task", entityId: created[0]?.id ?? web.id, summary: "Leo Perera moved WEB-1 to Done.", createdAt: new Date("2026-11-20T12:00:00.000Z") },
      { workspaceId: workspace.id, actorId: maya.id, action: "sprint.start", entityType: "sprint", entityId: active.id, summary: "Maya Fernando started Sprint 14.", createdAt: new Date("2026-12-01T12:00:00.000Z") },
      { workspaceId: workspace.id, actorId: maya.id, action: "comment.create", entityType: "task", entityId: hero?.id ?? web.id, summary: "Maya Fernando commented on the hero story.", createdAt: new Date("2026-12-05T08:00:00.000Z") },
    ],
  });
  await prisma.invitation.create({
    data: {
      workspaceId: workspace.id,
      email: "samira@velora.app",
      role: "MEMBER",
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      invitedById: maya.id,
      expiresAt: new Date(Date.now() + 14 * 86_400_000),
    },
  });
  console.log("Seeded Helio Labs.");
  void team;
}

type ProjectRef = { id: string; key: string; statusIds: Map<StatusCategory, string> };
type Spec = {
  project: ProjectRef;
  title: string;
  type: TaskType;
  category: StatusCategory;
  priority: Priority;
  assignee: string | null;
  points: number;
  sprint: string | null;
  due?: string;
  completedAt?: string;
  labels?: string[];
};

async function makeProject(
  workspaceId: string,
  key: string,
  name: string,
  description: string,
  color: string,
  icon: string,
  ownerId: string,
  memberId: string,
  viewerId: string,
): Promise<ProjectRef> {
  const project = await prisma.project.create({
    data: {
      workspaceId,
      key,
      name,
      description,
      color,
      icon,
      template: "scrum",
      startDate: new Date("2026-11-17T12:00:00.000Z"),
      dueDate: new Date("2026-12-19T12:00:00.000Z"),
      members: {
        create: [
          { userId: ownerId, role: "ADMIN" },
          { userId: memberId, role: "MEMBER" },
          { userId: viewerId, role: "VIEWER" },
        ],
      },
    },
  });
  const statusIds = new Map<StatusCategory, string>();
  for (let position = 0; position < STATUSES.length; position++) {
    const status = STATUSES[position];
    const row = await prisma.workflowStatus.create({
      data: { projectId: project.id, name: status.name, category: status.category, color: status.color, position },
    });
    statusIds.set(status.category, row.id);
  }
  return { id: project.id, key, statusIds };
}

async function addTask(workspaceId: string, spec: Spec) {
  const project = await prisma.project.update({ where: { id: spec.project.id }, data: { issueSeq: { increment: 1 } } });
  const statusId = spec.project.statusIds.get(spec.category)!;
  const task = await prisma.task.create({
    data: {
      workspaceId,
      projectId: spec.project.id,
      key: `${project.key}-${project.issueSeq}`,
      title: spec.title,
      description: spec.type === "BUG" ? "Steps are recorded in the latest build. **Expected** behavior is called out in the title." : "Tracked for the Helio Labs release.",
      type: spec.type,
      statusId,
      priority: spec.priority,
      assigneeId: spec.assignee,
      reporterId: (await prisma.user.findFirst({ where: { email: "maya@velora.app" } }))!.id,
      sprintId: spec.sprint,
      points: spec.points,
      dueDate: spec.due ? new Date(`${spec.due}T12:00:00.000Z`) : null,
      completedAt: spec.completedAt ? new Date(`${spec.completedAt}T12:00:00.000Z`) : null,
      rank: project.issueSeq * 100,
    },
  });
  if (spec.labels?.length) {
    await prisma.taskLabel.createMany({ data: spec.labels.map((labelId) => ({ taskId: task.id, labelId })) });
  }
  return task;
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
