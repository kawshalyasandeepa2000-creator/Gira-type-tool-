import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { getCurrentUser } from "@/server/auth";
import { getContext, requireTask } from "@/server/context";
import { d1 } from "@/server/db";
import { ActionError } from "@/server/errors";
import { fileTypes, matchesFileType, maxFileSize } from "@/server/storage";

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

  const db = d1();
  let linkFile: (id: string, now: string) => D1PreparedStatement;
  try {
    if (purpose === "avatar") {
      linkFile = (id, now) => db.prepare("UPDATE User SET avatarUrl=?, updatedAt=? WHERE id=?").bind(`/api/files/${id}`,now,user.id);
    } else if (purpose === "logo") {
      const ctx = await getContext();
      if (!ctx.admin) return errorResponse("Only admins can change the logo.", 403);
      linkFile = (id, now) => db.prepare("UPDATE Workspace SET logoUrl=?, updatedAt=? WHERE id=?").bind(`/api/files/${id}`,now,ctx.workspace.id);
    } else if (purpose === "attachment") {
      const taskId = form.get("taskId");
      if (typeof taskId !== "string" || !taskId || taskId.length > 191) return errorResponse("Choose a task.", 400);
      await requireTask(taskId, true);
      linkFile = (id, now) => db.prepare("INSERT INTO Attachment (id,taskId,fileId,createdAt) VALUES (?,?,?,?)").bind(randomUUID(),taskId,id,now);
    } else {
      return errorResponse("Invalid upload purpose.", 400);
    }
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.message, 403);
    throw error;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesFileType(file.type, bytes)) return errorResponse("The file does not match its declared type.", 400);
  const id = randomUUID();
  const now = new Date().toISOString();
  const storedName = `${id}.${extension}`;
  const filename = file.name.replace(/[^\w.\- ]/g, "").slice(0, 191) || "file";
  const statements = [
    db.prepare("INSERT INTO StoredFile (id,uploaderId,filename,storedName,mimeType,size,createdAt) VALUES (?,?,?,?,?,?,?)").bind(id,user.id,filename,storedName,file.type,file.size,now),
  ];
  const chunkSize = 256 * 1024;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = Uint8Array.from(bytes.subarray(offset, offset + chunkSize));
    statements.push(db.prepare("INSERT INTO StoredFileChunk (fileId,chunkIndex,data) VALUES (?,?,?)").bind(id,offset/chunkSize,chunk.buffer));
  }
  statements.push(linkFile(id,now));
  await db.batch(statements);
  return NextResponse.json({ ok: true, url: `/api/files/${id}` });
}
