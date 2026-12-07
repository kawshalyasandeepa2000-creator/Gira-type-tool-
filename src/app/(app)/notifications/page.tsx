import Link from "next/link";
import { getContext } from "@/server/context";
import { prisma } from "@/server/db";
import { markAllNotifications, markNotification } from "@/server/actions";
import { formatWhen } from "@/lib/utils";

export default async function NotificationsPage() {
  const ctx = await getContext();
  const notes = await prisma.notification.findMany({
    where: { userId: ctx.user.id, workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
  });
  return (
    <div className="page">
      <div className="spread">
        <div><div className="kicker">Inbox</div><h1>Notifications</h1></div>
        <form action={async () => { "use server"; await markAllNotifications(); }}><button className="btn" type="submit">Mark all read</button></form>
      </div>
      {notes.length === 0 && <div className="card glass empty"><h2>No notifications</h2><p className="muted">Assignments, mentions, comments, and deadlines show up here.</p></div>}
      {notes.map((note) => (
        <article key={note.id} className="card glass spread">
          <div>
            <strong>{note.title}</strong>
            <p className="muted">{note.body}</p>
            <span className="muted">{formatWhen(note.createdAt.toISOString(), ctx.user.timezone, true)} {note.readAt ? "· Read" : "· Unread"}</span>
          </div>
          <div className="row">
            {note.href && <Link href={note.href}>Open</Link>}
            {!note.readAt && <form action={async () => { "use server"; await markNotification(note.id); }}><button className="btn-ghost" type="submit">Mark read</button></form>}
          </div>
        </article>
      ))}
    </div>
  );
}
