import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { d1, prisma } from "@/server/db";
import { fileTypes } from "@/server/storage";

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

  const db = d1();
  const count = Math.ceil(file.size / (256 * 1024));
  const bytes = new Uint8Array(file.size);
  let offset = 0;
  for (let index=0; index<count; index++) {
    const chunk = await db.prepare("SELECT data FROM StoredFileChunk WHERE fileId=? AND chunkIndex=?").bind(id,index).first<{ data: number[] | ArrayBuffer }>();
    if (!chunk) return notFound();
    const data = chunk.data instanceof ArrayBuffer ? new Uint8Array(chunk.data) : Uint8Array.from(chunk.data);
    if (offset + data.length > file.size) return notFound();
    bytes.set(data, offset);
    offset += data.length;
  }
  if (offset !== file.size) return notFound();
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
}
