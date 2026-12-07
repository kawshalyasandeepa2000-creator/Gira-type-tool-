import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/server/auth";
import { getContext, requireTask } from "@/server/context";
import { prisma } from "@/server/db";
import { ActionError } from "@/server/errors";
import { fileTypes, matchesFileType, maxFileSize, storagePath } from "@/server/storage";

const maxRequestSize = maxFileSize + 64 * 1024;

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const appOrigin = process.env.APP_URL ? new URL(process.env.APP_URL).origin : new URL(request.url).origin;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== appOrigin)) {
    return errorResponse("Upload must come from Velora.", 403);
  }
  const user = await getCurrentUser();
  if (!user) return errorResponse("Sign in required.", 401);

  let size = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maxRequestSize) controller.error(new Error("Upload exceeds the request limit"));
      else controller.enqueue(chunk);
    },
  });
  let form: FormData;
  try {
    form = await new Response(request.body?.pipeThrough(limit), { headers: request.headers }).formData();
  } catch {
    return size > maxRequestSize
      ? errorResponse("Files must be 5 MB or smaller.", 413)
      : errorResponse("Invalid upload.", 400);
  }

  const file = form.get("file");
  const purpose = form.get("purpose") ?? "attachment";
  if (!(file instanceof File)) return errorResponse("Choose a file.", 400);
  if (file.size > maxFileSize) return errorResponse("Files must be 5 MB or smaller.", 413);
  const extension = fileTypes.get(file.type);
  if (!extension) return errorResponse("Use a PNG, JPG, WEBP, GIF, PDF, or text file.", 400);
  if ((purpose === "avatar" || purpose === "logo") && !file.type.startsWith("image/")) {
    return errorResponse("Choose an image.", 400);
  }

  let linkFile: (tx: Prisma.TransactionClient, id: string) => Promise<unknown>;
  try {
    if (purpose === "avatar") {
      linkFile = (tx, id) => tx.user.update({ where: { id: user.id }, data: { avatarUrl: `/api/files/${id}` } });
    } else if (purpose === "logo") {
      const ctx = await getContext();
      if (!ctx.admin) return errorResponse("Only admins can change the logo.", 403);
      linkFile = (tx, id) => tx.workspace.update({ where: { id: ctx.workspace.id }, data: { logoUrl: `/api/files/${id}` } });
    } else if (purpose === "attachment") {
      const taskId = form.get("taskId");
      if (typeof taskId !== "string" || !taskId || taskId.length > 191) return errorResponse("Choose a task.", 400);
      await requireTask(taskId, true);
      linkFile = (tx, id) => tx.attachment.create({ data: { taskId, fileId: id } });
    } else {
      return errorResponse("Invalid upload purpose.", 400);
    }
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.message, 403);
    throw error;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesFileType(file.type, bytes)) return errorResponse("The file does not match its declared type.", 400);
  const storedName = `${randomUUID()}.${extension}`;
  const target = storagePath(storedName)!;
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  try {
    const stored = await prisma.$transaction(async (tx) => {
      const row = await tx.storedFile.create({
        data: {
          uploaderId: user.id,
          filename: file.name.replace(/[^\w.\- ]/g, "").slice(0, 191) || "file",
          storedName,
          mimeType: file.type,
          size: file.size,
        },
      });
      await linkFile(tx, row.id);
      return row;
    });
    return NextResponse.json({ ok: true, url: `/api/files/${stored.id}` });
  } catch (error) {
    await rm(target, { force: true });
    throw error;
  }
}
