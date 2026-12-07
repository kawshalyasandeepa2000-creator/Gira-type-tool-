import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";
import assert from "node:assert/strict";

const prisma = new PrismaClient();
const secret = new TextEncoder().encode(process.env.AUTH_SECRET);
const baseUrl = process.env.SMOKE_BASE_URL || "http://localhost:3456";
if (secret.length < 32) throw new Error("Set AUTH_SECRET for the disposable smoke-test database.");

async function session(email: string, withWorkspace = true) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const expiresAt = new Date(Date.now() + 86400000);
  const created = await prisma.session.create({ data: { userId: user.id, expiresAt } });
  const token = await new SignJWT({ sid: created.id, uid: user.id })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1d")
    .sign(secret);
  const member = await prisma.workspaceMember.findFirstOrThrow({ where: { userId: user.id } });
  return withWorkspace ? `velora_session=${token}; velora_workspace=${member.workspaceId}` : `velora_session=${token}`;
}

async function hit(cookie: string, path: string, status = 200) {
  const response = await fetch(new URL(path, baseUrl), { headers: { cookie }, redirect: "manual" });
  const body = await response.text();
  assert.equal(response.status, status, path);
  assert.doesNotMatch(body, /Application error|Server Components render/i, path);
  console.log(path, response.status);
  return { response, body };
}

async function main() {
  await hit("", "/dashboard", 307);
  await hit("velora_session=expired", "/login");
  const maya = await session("maya@velora.app", false);
  const web = await prisma.project.findFirstOrThrow({ where: { key: "WEB" } });
  const task = await prisma.task.findFirstOrThrow();
  const paths = [
    "/dashboard",
    "/my-work",
    "/projects",
    "/tasks",
    "/tasks?priority=invalid&project=one&project=two",
    "/board",
    "/scrum",
    "/backlog",
    "/sprints",
    "/calendar",
    "/timeline",
    "/reports",
    "/teams",
    "/users",
    "/notifications",
    "/activity",
    "/settings",
    "/search?q=hero",
    "/search?q=one&q=two",
    `/projects/${web.id}`,
    `/projects/${web.id}/board`,
    `/projects/${web.id}/settings`,
    `/tasks/${task.id}`,
  ];
  for (const path of paths) await hit(maya, path);
  const noor = await session("noor@velora.app");
  assert.match((await hit(noor, "/users")).body, /Admins only/);
  const attachment = await prisma.attachment.findFirstOrThrow({ include: { task: true } });
  const path = `/api/files/${attachment.fileId}`;
  await hit("", path, 401);
  assert.match((await hit(maya, path)).body, /launch notes/);
  const viewer = await prisma.user.findUniqueOrThrow({ where: { email: "noor@velora.app" } });
  const member = await prisma.projectMember.findUniqueOrThrow({
    where: { projectId_userId: { projectId: attachment.task.projectId, userId: viewer.id } },
  });
  await hit(noor, path);
  await prisma.projectMember.delete({ where: { id: member.id } });
  try {
    await hit(noor, path, 404);
  } finally {
    await prisma.projectMember.create({ data: member });
  }
  const before = await prisma.storedFile.count();
  const form = new FormData();
  form.set("file", new File(["test"], "denied.txt", { type: "text/plain" }));
  form.set("taskId", attachment.taskId);
  const denied = await fetch(new URL("/api/upload", baseUrl), { method: "POST", headers: { cookie: noor }, body: form });
  assert.equal(denied.status, 403);
  assert.equal(await prisma.storedFile.count(), before);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
