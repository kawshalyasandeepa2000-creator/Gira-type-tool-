import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { fileTypes, storagePath } from "@/server/storage";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await context.params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  if (id.length > 191) return notFound();
  const file = await prisma.storedFile.findUnique({ where: { id } });
  if (!file) return notFound();

  if (!user.isSuperAdmin) {
    const fileUrl = `/api/files/${id}`;
    const [attachment, logo, avatar] = await Promise.all([
      prisma.attachment.findFirst({
        where: {
          fileId: id,
          task: {
            project: {
              workspace: { members: { some: { userId: user.id } } },
              OR: [
                { workspace: { members: { some: { userId: user.id, role: { in: ["OWNER", "ADMIN"] } } } } },
                { members: { some: { userId: user.id } } },
              ],
            },
          },
        },
        select: { id: true },
      }),
      prisma.workspace.findFirst({
        where: { logoUrl: fileUrl, members: { some: { userId: user.id } } },
        select: { id: true },
      }),
      prisma.user.findFirst({
        where: {
          id: file.uploaderId,
          avatarUrl: fileUrl,
          OR: [
            { id: user.id },
            { memberships: { some: { workspace: { members: { some: { userId: user.id } } } } } },
          ],
        },
        select: { id: true },
      }),
    ]);
    if (!attachment && !logo && !avatar) return notFound();
  }

  const target = storagePath(file.storedName);
  if (!target) return notFound();
  try {
    const bytes = await readFile(target);
    const contentType = fileTypes.has(file.mimeType) ? file.mimeType : "application/octet-stream";
    const disposition = contentType.startsWith("image/") ? "inline" : "attachment";
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16)}`)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return notFound();
    throw error;
  }
}
