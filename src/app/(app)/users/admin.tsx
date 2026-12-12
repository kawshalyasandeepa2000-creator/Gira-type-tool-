"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createUser, inviteMember, removeMember, revokeInvite, setMemberRole, setUserActive } from "@/server/actions";

export function UsersAdmin({
  members,
  invites,
}: {
  members: { id: string; name: string; email: string; role: string; active: boolean; title: string | null }[];
  invites: { id: string; email: string; role: string; status: string }[];
}) {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [q, setQ] = useState("");
  const visible = members.filter((member) => `${member.name} ${member.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page">
      <div><div className="kicker">Access</div><h1>Users</h1></div>
      <div className="grid-2">
        <form className="card glass page" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await inviteMember({ email: String(form.get("email")), role: String(form.get("role")) as "MEMBER" });
          if (!result.ok) toast.error(result.error);
          else { setLink(result.href || ""); toast.success(result.message); router.refresh(); }
        }}>
          <h2>Invite</h2>
          <input className="field" type="email" name="email" required placeholder="Email" aria-label="Invite email" />
          <select className="field" name="role" aria-label="Invite role"><option value="MEMBER">Team member</option><option value="ADMIN">Organization admin</option><option value="VIEWER">Viewer</option></select>
          <button className="btn-primary" type="submit">Create invite link</button>
          {link && <a href={link}>{link}</a>}
        </form>
        <form className="card glass page" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await createUser({
            name: String(form.get("name")),
            email: String(form.get("email")),
            password: String(form.get("password")),
            administratorVerified: form.get("administratorVerified") === "on",
            role: String(form.get("role")) as "MEMBER",
          });
          if (!result.ok) toast.error(result.error);
          else { toast.success(result.message); router.refresh(); }
        }}>
          <h2>Create user</h2>
          <input className="field" name="name" required placeholder="Name" aria-label="Name" />
          <input className="field" type="email" name="email" required placeholder="Email" aria-label="Email" />
          <input className="field" type="password" name="password" required placeholder="Temporary password" aria-label="Temporary password" />
          <select className="field" name="role" aria-label="Role"><option value="MEMBER">Team member</option><option value="ADMIN">Organization admin</option><option value="VIEWER">Viewer</option></select>
          <label className="row"><input type="checkbox" name="administratorVerified" /> I have verified this user’s identity and email; allow sign-in without a verification email.</label>
          <button className="btn" type="submit">Add user</button>
        </form>
      </div>
      <input className="field" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search people" aria-label="Search users" />
      {visible.map((member) => (
        <article key={member.id} className="card glass spread">
          <div>
            <strong>{member.name}</strong>
            <div className="muted">{member.email} · {member.title || "No title"} · {member.active ? "Active" : "Deactivated"}</div>
          </div>
          <div className="row">
            <select className="field" defaultValue={member.role} aria-label={`Role for ${member.name}`} onChange={async (event) => {
              const result = await setMemberRole({ userId: member.id, role: event.target.value as "MEMBER" });
              if (!result.ok) toast.error(result.error); else router.refresh();
            }}>
              <option value="OWNER">Organization admin</option>
              <option value="ADMIN">Admin</option>
              <option value="MEMBER">Team member</option>
              <option value="VIEWER">Viewer</option>
            </select>
            <button className="btn" type="button" onClick={async () => {
              const result = await setUserActive({ userId: member.id, active: !member.active });
              if (!result.ok) toast.error(result.error); else router.refresh();
            }}>{member.active ? "Deactivate" : "Reactivate"}</button>
            <button className="btn-ghost" type="button" onClick={async () => {
              if (!confirm(`Remove ${member.name} from this workspace?`)) return;
              const result = await removeMember(member.id);
              if (!result.ok) toast.error(result.error); else router.refresh();
            }}>Remove</button>
          </div>
        </article>
      ))}
      <h2>Invitations</h2>
      {invites.length === 0 && <p className="muted">No invitations yet.</p>}
      {invites.map((invite) => (
        <div key={invite.id} className="card glass spread">
          <span>{invite.email} · {invite.role} · {invite.status}</span>
          {invite.status === "PENDING" && <button className="btn-ghost" type="button" onClick={async () => { await revokeInvite(invite.id); router.refresh(); }}>Revoke</button>}
        </div>
      ))}
    </div>
  );
}
