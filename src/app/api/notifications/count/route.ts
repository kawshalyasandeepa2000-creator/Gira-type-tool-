import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { d1 } from "@/server/db";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ count: 0, notifications: [] }, { status: 401, headers });
  const workspace = new URL(request.url).searchParams.get("workspace");
  if (!workspace) return NextResponse.json({ count: 0, notifications: [] }, { status: 400, headers });
  const db = d1();
  const access = "EXISTS (SELECT 1 FROM WorkspaceMember WHERE userId=?1 AND workspaceId=?2) OR ?3=1";
  const [counts, items] = await db.batch([
    db.prepare("SELECT COUNT(*) AS count FROM Notification WHERE userId=?1 AND workspaceId=?2 AND readAt IS NULL AND (" + access + ")").bind(user.id,workspace,user.isSuperAdmin?1:0),
    db.prepare("SELECT id,title,body,href,readAt,createdAt FROM Notification WHERE userId=?1 AND workspaceId=?2 AND (" + access + ") ORDER BY createdAt DESC,id DESC LIMIT 8").bind(user.id,workspace,user.isSuperAdmin?1:0),
  ]);
  return NextResponse.json({
    count: Number(counts.results[0]?.count ?? 0),
    notifications: items.results.map(item => ({
      id: String(item.id), title: String(item.title), body: String(item.body),
      href: typeof item.href === "string" && item.href.startsWith("/") && !item.href.startsWith("//") ? item.href : null,
      read: item.readAt != null, createdAt: String(item.createdAt),
    })),
  }, { headers });
}
